"use client";

import React, { useMemo, useState } from "react";
import { Lead, LeadActivity, User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge, StatusDotTone } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import { Input } from "@/components/ui/input";
import {
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  MessageSquare,
  FileText,
  CalendarClock,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCw,
  Search,
  Send,
  ChevronDown,
  ChevronUp,
  Layers,
  UserCheck,
  Tag,
  Sparkles,
  Play,
  Smartphone,
} from "lucide-react";

interface LeadTimelineProps {
  lead: Lead;
  activities: LeadActivity[];
  loading: boolean;
  onRefresh: () => void;
  onAddNote: (noteText: string) => Promise<void>;
  currentUser?: User | null;
}

type TabFilter = "all" | "calls" | "whatsapp" | "notes" | "system";

type SessionEntry =
  | {
      kind: "call_session";
      key: string;
      callAct: LeadActivity;
      dispAct?: LeadActivity;
      stageAct?: LeadActivity;
      callbackAct?: LeadActivity;
      timestamp: string;
    }
  | {
      kind: "outcome_session";
      key: string;
      dispAct: LeadActivity;
      stageAct?: LeadActivity;
      callbackAct?: LeadActivity;
      timestamp: string;
    }
  | {
      kind: "system_stack";
      key: string;
      items: LeadActivity[];
      timestamp: string;
    }
  | {
      kind: "single";
      key: string;
      item: LeadActivity;
      timestamp: string;
    };

function parseMeta(raw: any): Record<string, any> | null {
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

function toUtcDate(iso: string): Date {
  const s = String(iso || "").trim();
  if (!s) return new Date(NaN);
  // SQLite CURRENT_TIMESTAMP "YYYY-MM-DD HH:MM:SS" is UTC without 'Z'
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    return new Date(s.replace(" ", "T") + "Z");
  }
  return new Date(s);
}

function toUtcMs(iso: string): number {
  return toUtcDate(iso).getTime();
}

function formatClock(iso: string): string {
  const d = toUtcDate(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateLabel(iso: string): string {
  const d = toUtcDate(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
}

function formatDur(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r > 0 ? `${m}m ${r}s` : `${m}m`;
}

function getCallTypeVisual(callTypeRaw: string, durationSec: number) {
  const ct = String(callTypeRaw || "outgoing").trim().toLowerCase();
  if (ct.includes("reject")) {
    return {
      Icon: PhoneMissed,
      label: "Rejected",
      pillClass: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
      iconClass: "text-rose-600 dark:text-rose-400",
    };
  }
  if (ct.includes("miss")) {
    return {
      Icon: PhoneMissed,
      label: "Missed",
      pillClass: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20",
      iconClass: "text-rose-600 dark:text-rose-400",
    };
  }
  if (ct === "incoming" || ct === "inbound" || ct === "in" || ct.includes("incoming") || ct.includes("inbound")) {
    return {
      Icon: PhoneIncoming,
      label: "Incoming",
      pillClass: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20",
      iconClass: "text-sky-600 dark:text-sky-400",
    };
  }
  if (durationSec >= 5) {
    return {
      Icon: PhoneOutgoing,
      label: "Outgoing",
      pillClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20",
      iconClass: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (durationSec >= 1 && durationSec < 5) {
    return {
      Icon: PhoneOutgoing,
      label: "Short Drop",
      pillClass: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20",
      iconClass: "text-amber-600 dark:text-amber-400",
    };
  }
  return {
    Icon: PhoneOutgoing,
    label: "Not Picked",
    pillClass: "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20",
    iconClass: "text-blue-600 dark:text-blue-400",
  };
}

function getActivityValueLabel(act: LeadActivity): string | null {
  if (act.new_value) {
    return act.old_value ? `${act.old_value} → ${act.new_value}` : act.new_value;
  }
  const t = String(act.activity_type || "").toLowerCase();
  if (t === "note") return "Note";
  if (t === "whatsapp") return "WhatsApp";
  if (t === "callback_scheduled") return "Scheduled";
  if (t === "assigned") return "Assigned";
  if (t === "created") return "New";
  if (t === "stage_change") return "Stage";
  if (t === "call_attempt") return "Attempt";
  if (t === "disposition") return "Outcome";
  if (t === "field_update") return "Updated";
  return t ? t.replace(/_/g, " ") : null;
}

function isSystemNoise(act: LeadActivity): boolean {
  const t = String(act.activity_type || "");
  if (t === "field_update" || t === "tag") return true;
  if (String(act.title || "").startsWith("Outbound Call Initiated")) return true;
  return false;
}

function isOutcomeActivity(act: LeadActivity): boolean {
  if (isSystemNoise(act)) return false;
  const t = String(act.activity_type || "");
  return t === "disposition" || t === "call_attempt";
}

function pairIntoSessions(items: LeadActivity[]): SessionEntry[] {
  const usedIds = new Set<number>();
  const sessionByFirstId = new Map<number, SessionEntry>();
  const windowMs = 2 * 60 * 60 * 1000; // ±2 hours fallback
  const foldMs = 30 * 1000; // ±30 seconds for stage_change & callback_scheduled

  const collectDispSideEffects = (dispAct: LeadActivity) => {
    let stageAct: LeadActivity | undefined;
    let callbackAct: LeadActivity | undefined;
    const dispMs = toUtcMs(dispAct.created_at);
    if (!Number.isNaN(dispMs)) {
      for (let j = 0; j < items.length; j++) {
        const cand = items[j];
        if (usedIds.has(cand.id)) continue;
        if (cand.activity_type !== "stage_change" && cand.activity_type !== "callback_scheduled") {
          continue;
        }
        const candMs = toUtcMs(cand.created_at);
        if (Number.isNaN(candMs) || Math.abs(candMs - dispMs) > foldMs) continue;
        if (cand.activity_type === "stage_change" && !stageAct) {
          stageAct = cand;
          usedIds.add(cand.id);
        } else if (cand.activity_type === "callback_scheduled" && !callbackAct) {
          callbackAct = cand;
          usedIds.add(cand.id);
        }
      }
    }
    return { stageAct, callbackAct };
  };

  // PASS 1: Pair every CallSync call with its matching Outcome (disposition/call_attempt) + side-effects
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    if (usedIds.has(act.id) || act.activity_type !== "call") continue;

    const cMeta = parseMeta(act.metadata);
    const callLogId = cMeta?.call_log_id ? Number(cMeta.call_log_id) : null;
    const actMs = toUtcMs(act.created_at);
    const callConnected = Number(cMeta?.duration_sec || 0) > 0;

    let matchedDisp: LeadActivity | undefined;

    // 1. Exact call_log_id match
    if (callLogId) {
      for (let j = 0; j < items.length; j++) {
        const cand = items[j];
        if (usedIds.has(cand.id) || !isOutcomeActivity(cand)) continue;
        const dMeta = parseMeta(cand.metadata);
        if (dMeta?.call_log_id && Number(dMeta.call_log_id) === callLogId) {
          matchedDisp = cand;
          break;
        }
      }
    }

    // 2. Smart scoring fallback within ±2h (allows matching when call_log_id is missing on callAct)
    if (!matchedDisp && !Number.isNaN(actMs)) {
      let bestScore = -Infinity;
      for (let j = 0; j < items.length; j++) {
        const cand = items[j];
        if (usedIds.has(cand.id) || !isOutcomeActivity(cand)) continue;
        const dMeta = parseMeta(cand.metadata);
        if (dMeta?.call_log_id && callLogId && Number(dMeta.call_log_id) !== callLogId) continue;
        const candMs = toUtcMs(cand.created_at);
        if (Number.isNaN(candMs)) continue;
        const diffMs = Math.abs(candMs - actMs);
        if (diffMs > windowMs) continue;

        let score = -(diffMs / 60000);
        if (act.performed_by_id && cand.performed_by_id && act.performed_by_id === cand.performed_by_id) {
          score += 50;
        }
        const isUnreach = String(cand.activity_type) === "call_attempt" || dMeta?.is_unreachable === true;
        if ((isUnreach && !callConnected) || (!isUnreach && callConnected)) {
          score += 30;
        }
        if (actMs <= candMs + 2 * 60 * 1000) {
          score += 15;
        }
        if (score > bestScore) {
          bestScore = score;
          matchedDisp = cand;
        }
      }
    }

    let stageAct: LeadActivity | undefined;
    let callbackAct: LeadActivity | undefined;
    if (matchedDisp) {
      usedIds.add(matchedDisp.id);
      const side = collectDispSideEffects(matchedDisp);
      stageAct = side.stageAct;
      callbackAct = side.callbackAct;
    }

    usedIds.add(act.id);
    sessionByFirstId.set(act.id, {
      kind: "call_session",
      key: `cs_${act.id}`,
      callAct: act,
      dispAct: matchedDisp,
      stageAct,
      callbackAct,
      timestamp: act.created_at,
    });
  }

  // PASS 2: Standalone outcomes (disposition / call_attempt) claim their stage_change & callback_scheduled
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    if (usedIds.has(act.id) || !isOutcomeActivity(act)) continue;
    usedIds.add(act.id);
    const { stageAct, callbackAct } = collectDispSideEffects(act);
    sessionByFirstId.set(act.id, {
      kind: "outcome_session",
      key: `os_${act.id}`,
      dispAct: act,
      stageAct,
      callbackAct,
      timestamp: act.created_at,
    });
  }

  // PASS 3: Emit in original chronological order, collapsing consecutive system noise
  const entries: SessionEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    const built = sessionByFirstId.get(act.id);
    if (built) {
      entries.push(built);
      continue;
    }
    if (usedIds.has(act.id)) continue;

    if (isSystemNoise(act)) {
      const stack: LeadActivity[] = [act];
      usedIds.add(act.id);
      let k = i + 1;
      while (k < items.length) {
        if (sessionByFirstId.has(items[k].id)) break;
        if (!usedIds.has(items[k].id) && isSystemNoise(items[k])) {
          stack.push(items[k]);
          usedIds.add(items[k].id);
          k++;
        } else {
          break;
        }
      }
      if (stack.length > 1) {
        entries.push({
          kind: "system_stack",
          key: `stk_${act.id}`,
          items: stack,
          timestamp: act.created_at,
        });
      } else {
        entries.push({
          kind: "single",
          key: `s_${act.id}`,
          item: act,
          timestamp: act.created_at,
        });
      }
      continue;
    }

    usedIds.add(act.id);
    entries.push({
      kind: "single",
      key: `s_${act.id}`,
      item: act,
      timestamp: act.created_at,
    });
  }

  return entries;
}

function getVerificationState(status: any, meta?: Record<string, any> | null): {
  key: string;
  label: string;
  tone: StatusDotTone;
  dotClass: string;
  Icon: typeof AlertTriangle;
} | null {
  const flag = meta?.verification_flag;
  const legacyMismatch = meta?.call_mismatch;
  const isAutoRnr = meta?.auto_rnr === true || meta?.auto_logged === true;
  const isOtherPhone = status === "exempt" || (Boolean(meta?.call_source) && meta?.call_source !== "callsync");

  if (flag === "mismatch_unanswered" || legacyMismatch === "no_answer_connected_outcome") {
    return {
      key: "mismatch_unanswered",
      label: "Mismatch: Call Not Answered",
      tone: "danger",
      dotClass: "bg-rose-500",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_short_call") {
    return {
      key: "mismatch_short_call",
      label: "Mismatch: Short Call",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_connected_rnr" || legacyMismatch === "answered_unreachable_outcome") {
    return {
      key: "mismatch_connected_rnr",
      label: "Mismatch: Call Connected",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: AlertTriangle,
    };
  }
  if (isAutoRnr) {
    return {
      key: "auto_rnr",
      label: "Auto-Synced RNR",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: PhoneMissed,
    };
  }
  if (isOtherPhone) {
    return {
      key: "other_phone",
      label: "Other Phone",
      tone: "neutral",
      dotClass: "bg-slate-400 dark:bg-slate-500",
      Icon: Smartphone,
    };
  }
  if (status === true) {
    return {
      key: "verified",
      label: "Verified",
      tone: "positive",
      dotClass: "bg-emerald-500",
      Icon: CheckCircle2,
    };
  }
  if (status === "pending") {
    return {
      key: "pending",
      label: "Verifying (5m)",
      tone: "info",
      dotClass: "bg-blue-500",
      Icon: Clock,
    };
  }
  if (status === false) {
    return {
      key: "unverified",
      label: "Unverified — No Call Log",
      tone: "danger",
      dotClass: "bg-rose-500",
      Icon: AlertTriangle,
    };
  }
  return null;
}

const VERIFICATION_DESCRIPTIONS: Record<string, string> = {
  verified: "Verified: Matched a CallSync phone record whose duration agrees with the logged outcome.",
  pending: "Verifying (5m): Waiting up to 5 minutes for CallSync to sync the phone call record.",
  unverified: "Unverified — No Call Log: No matching CallSync record was found within the 5-minute window.",
  mismatch_unanswered: "Mismatch: Call Not Answered (0s) in CallSync, but a connected outcome was logged.",
  mismatch_short_call: "Mismatch: Short Drop (1–4s) in CallSync, but a connected outcome was logged.",
  mismatch_connected_rnr: "Mismatch: Call Connected (>=5s) in CallSync, but an unreachable/RNR outcome was logged.",
  other_phone: "Other Phone: Logged using an alternate/unlinked phone number outside the primary CallSync match.",
  auto_rnr: "Auto-Synced RNR: Automatically logged from an unanswered CallSync call attempt.",
};

function VerificationPill({ status, meta }: { status: any; meta?: Record<string, any> | null }) {
  const state = getVerificationState(status, meta);
  if (!state) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <StatusDotBadge tone={state.tone} className="text-[10px] h-4 px-1.5 py-0">
        <span>{state.label}</span>
      </StatusDotBadge>
      <InfoTip
        label={state.label}
        description={
          VERIFICATION_DESCRIPTIONS[state.key] ||
          "CallSync verification status: Verified, Verifying (5m), Unverified — No Call Log, Mismatch, or Other Phone."
        }
      />
    </span>
  );
}

export function LeadTimeline({
  activities,
  loading,
  onRefresh,
  onAddNote,
}: LeadTimelineProps) {
  const [filter, setFilter] = useState<TabFilter>("all");
  const [search, setSearch] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [audioOpenKeys, setAudioOpenKeys] = useState<Set<string>>(new Set());

  const toggleExpand = (k: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const toggleAudio = (k: string) => {
    setAudioOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const stats = useMemo(() => {
    let calls = 0;
    let connected = 0;
    let whatsapp = 0;
    let notes = 0;
    for (const a of activities) {
      if (a.activity_type === "call") {
        calls++;
        const m = parseMeta(a.metadata);
        if ((m?.duration_sec || 0) > 0) connected++;
      } else if (a.activity_type === "whatsapp" || a.activity_type === "communication") {
        whatsapp++;
      } else if (a.activity_type === "note") {
        notes++;
      }
    }
    return { calls, connected, whatsapp, notes };
  }, [activities]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities
      .filter((a) => {
        if (filter === "calls" && !["call", "disposition", "call_attempt", "callback_scheduled"].includes(String(a.activity_type))) {
          return false;
        }
        if (filter === "whatsapp" && !["whatsapp", "communication"].includes(a.activity_type)) {
          return false;
        }
        if (filter === "notes" && a.activity_type !== "note") {
          return false;
        }
        if (filter === "system" && !isSystemNoise(a) && !["assigned", "stage_change", "created"].includes(a.activity_type)) {
          return false;
        }
        if (q) {
          const hay = `${a.title} ${a.description || ""} ${a.new_value || ""} ${a.performed_by_name || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => toUtcMs(b.created_at) - toUtcMs(a.created_at));
  }, [activities, filter, search]);

  const groupedByDate = useMemo(() => {
    const sessions = pairIntoSessions(filtered);
    const map = new Map<string, SessionEntry[]>();
    for (const s of sessions) {
      const label = formatDateLabel(s.timestamp);
      const list = map.get(label) || [];
      list.push(s);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setSavingNote(true);
    try {
      await onAddNote(noteInput.trim());
      setNoteInput("");
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Compact 2-Row Filter + Quick Note Strip */}
      <div className="rounded-lg border border-border bg-card shadow-none px-3 py-2 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "calls", label: "Calls" },
              { id: "whatsapp", label: "WhatsApp" },
              { id: "notes", label: "Notes" },
              { id: "system", label: "System" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`h-6 px-2 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                filter === t.id
                  ? "bg-muted text-foreground border-border"
                  : "bg-transparent text-muted-foreground border-transparent hover:text-foreground hover:bg-muted/40"
              }`}
            >
              {t.label}
            </button>
          ))}

          <span className="text-[11px] text-muted-foreground tabular-nums ml-auto flex items-center gap-1.5">
            <span>{stats.calls} calls ({stats.connected})</span>
            <span>·</span>
            <span>{stats.whatsapp} WA</span>
            <span>·</span>
            <span>{stats.notes} notes</span>
          </span>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="h-6 px-1.5 text-xs rounded-md text-muted-foreground hover:text-foreground"
            title="Refresh timeline"
          >
            <RotateCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
          <div className="relative w-full sm:w-[170px] shrink-0">
            <Search className="w-3 h-3 absolute left-2 top-2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search timeline..."
              className="h-7 pl-6 text-xs rounded-md border-border shadow-none"
            />
          </div>
          <form onSubmit={handleNoteSubmit} className="flex gap-1.5 flex-1 min-w-[180px]">
            <Input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add a quick note to timeline..."
              className="h-7 text-xs rounded-md border-border shadow-none"
            />
            <Button type="submit" size="sm" disabled={savingNote || !noteInput.trim()} className="h-7 px-2.5 text-xs rounded-md gap-1">
              <Send className="w-3 h-3" />
              <span>Save</span>
            </Button>
          </form>
        </div>
      </div>

      {/* Single Continuous Flat Chronological Feed */}
      {loading && activities.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">Loading timeline...</div>
      ) : groupedByDate.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
          No matching timeline events.
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card shadow-none overflow-hidden divide-y divide-border">
          {groupedByDate.map(([dateLabel, entries]) => (
            <div key={dateLabel}>
              <div className="px-3 py-1.5 bg-muted/30 text-xs font-medium text-muted-foreground border-b border-border">
                {dateLabel}
              </div>

              <div className="divide-y divide-border">
                {entries.map((entry) => {
                  if (entry.kind === "call_session") {
                    const { callAct, dispAct, stageAct, callbackAct } = entry;
                    const cMeta = parseMeta(callAct.metadata) || {};
                    const dMeta = dispAct ? parseMeta(dispAct.metadata) || {} : null;
                    const callType = String(cMeta.call_type || "outgoing").toLowerCase();
                    const dur = Number(cMeta.duration_sec || 0);
                    const ring = cMeta.ring_sec;
                    const isExpanded = expandedKeys.has(entry.key);

                    const callVisual = getCallTypeVisual(callType, dur);
                    const CallIcon = callVisual.Icon;

                    const verState = dMeta ? getVerificationState(dMeta.call_verified, dMeta) : null;
                    const isCrossCaller = Boolean(cMeta.cross_caller || dMeta?.cross_caller);
                    const railDotClass = verState
                      ? verState.dotClass
                      : dur >= 5
                      ? "bg-emerald-500/70"
                      : "bg-muted-foreground/40";

                    return (
                      <div
                        key={entry.key}
                        className="px-3 py-2.5 space-y-1.5 hover:bg-muted/20 transition-colors"
                      >
                        {/* Tier 1: Primary Call & Outcome Signal */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            {!verState && (
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${railDotClass}`} />
                            )}
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 h-5 rounded-md border text-[11px] font-medium shrink-0 ${callVisual.pillClass}`}
                            >
                              <CallIcon className={`w-3 h-3 shrink-0 ${callVisual.iconClass}`} />
                              <span>{callVisual.label}</span>
                            </span>
                            <Badge variant="outline" className="text-[11px] h-5 px-1.5 py-0 rounded-md border-border tabular-nums font-normal text-muted-foreground">
                              {dur > 0 ? `Talk ${formatDur(dur)}` : "No Answer"}
                              {ring ? ` · Ring ${ring}s` : ""}
                            </Badge>
                            {cMeta.matched_label && (
                              <span className="inline-flex items-center gap-1">
                                <Badge variant="secondary" className="text-[11px] h-5 px-1.5 py-0 rounded-md font-medium">
                                  {cMeta.matched_label} #
                                </Badge>
                                <InfoTip
                                  label="Matched Phone Number"
                                  description="Indicates which phone number on this lead (Primary, WhatsApp, or Alternate) matched the synced CallSync call."
                                />
                              </span>
                            )}
                            {dispAct?.new_value && (
                              <Badge variant="outline" className="text-[11px] h-5 px-2 py-0 rounded-md bg-muted/60 text-foreground border-border font-medium">
                                {dispAct.new_value}
                              </Badge>
                            )}
                            {isCrossCaller && (
                              <Badge
                                variant="outline"
                                className="text-[11px] h-5 px-1.5 py-0 gap-1 rounded-md border-border bg-muted/40 text-foreground font-normal"
                              >
                                <UserCheck className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  Called by {callAct.performed_by_name || cMeta.caller_name || dMeta?.caller_name || "Colleague"}
                                  {(cMeta.assigned_to_name || dMeta?.assigned_to_name) ? ` · Assigned to ${cMeta.assigned_to_name || dMeta?.assigned_to_name}` : ""}
                                </span>
                              </Badge>
                            )}
                            {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                            {cMeta.never_attended === 1 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 px-1.5 py-0 rounded-md border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400 font-medium"
                              >
                                Never Attended
                              </Badge>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {formatClock(entry.timestamp)}
                            </span>
                            {cMeta.attempt_summary && (
                              <button
                                type="button"
                                onClick={() => toggleExpand(entry.key)}
                                className="p-0.5 rounded hover:bg-muted text-muted-foreground cursor-pointer"
                                title="More call stats"
                              >
                                {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Tier 2: Actors, Voice Broadcast Details, Stage Transition, Callback & Recording */}
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap pl-3">
                          <span className="font-medium text-foreground/80">
                            {callAct.performed_by_name || "Caller"}
                          </span>
                          {cMeta.source === "voice_broadcast" && (
                            <>
                              {cMeta.dtmf !== undefined && cMeta.dtmf !== null && String(cMeta.dtmf).trim() !== "" && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-4 px-1.5 py-0 rounded-md border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300 font-semibold tabular-nums"
                                >
                                  DTMF: Key {String(cMeta.dtmf)}
                                </Badge>
                              )}
                              {cMeta.ivr_name && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-4 px-1.5 py-0 rounded-md border-border bg-muted/40 text-foreground font-normal"
                                >
                                  IVR: {String(cMeta.ivr_name)}
                                </Badge>
                              )}
                              {cMeta.campaign_name && (
                                <span className="text-[11px] text-muted-foreground">
                                  · Campaign: <span className="text-foreground/80 font-medium">{String(cMeta.campaign_name)}</span>
                                </span>
                              )}
                              {cMeta.did_used && (
                                <span className="text-[11px] font-mono text-muted-foreground">
                                  · DID: {String(cMeta.did_used)}
                                </span>
                              )}
                              {cMeta.hangup_cause && (
                                <span className="text-[11px] text-muted-foreground">
                                  · {String(cMeta.hangup_cause)}
                                </span>
                              )}
                            </>
                          )}
                          {cMeta.contact_number && (
                            <span className="tabular-nums text-[11px]">· {cMeta.contact_number}</span>
                          )}
                          {cMeta.contact_name && (
                            <span className="text-[11px] text-muted-foreground">({cMeta.contact_name})</span>
                          )}
                          {cMeta.sim_label && (
                            <Badge
                              variant="outline"
                              className="text-[10px] h-4 px-1.5 py-0 rounded-md border-border bg-muted/30 text-muted-foreground font-normal"
                            >
                              {cMeta.sim_label}
                            </Badge>
                          )}
                          {Number(cMeta.callback_after_sec) > 0 && (
                            <Badge
                              variant="outline"
                              className="text-[10px] h-4 px-1.5 py-0 rounded-md border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-normal tabular-nums"
                            >
                              Callback in {formatDur(Number(cMeta.callback_after_sec))}
                            </Badge>
                          )}
                          {Number(cMeta.attempts_after_missed) > 0 && (
                            <Badge
                              variant="outline"
                              className="text-[10px] h-4 px-1.5 py-0 rounded-md border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-normal tabular-nums"
                            >
                              {cMeta.attempts_after_missed}x retry
                            </Badge>
                          )}
                          {dispAct?.performed_by_name &&
                            dispAct.performed_by_name !== callAct.performed_by_name && (
                              <span className="text-[11px]">
                                · Outcome by <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                              </span>
                            )}
                          {stageAct?.new_value && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal">
                              <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                              <span>
                                {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                              </span>
                            </Badge>
                          )}
                          {callbackAct?.new_value && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal tabular-nums">
                              <CalendarClock className="w-2.5 h-2.5 text-muted-foreground" />
                              <span>
                                Callback:{" "}
                                {new Date(callbackAct.new_value).toLocaleString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </Badge>
                          )}
                          {cMeta.recording_url && (
                            <button
                              type="button"
                              onClick={() => toggleAudio(entry.key)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background text-foreground text-[11px] font-medium hover:bg-muted cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5 text-muted-foreground" />
                              <span>{audioOpenKeys.has(entry.key) ? "Hide Recording" : "Play Recording"}</span>
                            </button>
                          )}
                        </div>

                        {cMeta.recording_url && audioOpenKeys.has(entry.key) && (
                          <div className="pl-3">
                            <audio
                              controls
                              autoPlay
                              preload="none"
                              src={cMeta.recording_url}
                              className="w-full h-8"
                            />
                          </div>
                        )}

                        {/* Tier 3: Outcome Notes & Remarks */}
                        {(dispAct?.description || cMeta.note) && (
                          <div className="ml-3 border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap space-y-0.5">
                            {dispAct?.description && <div>{dispAct.description}</div>}
                            {cMeta.note && <div className="text-muted-foreground">Phone Note: {cMeta.note}</div>}
                          </div>
                        )}

                        {isExpanded && cMeta.attempt_summary && (
                          <div className="pl-3 text-[11px] text-muted-foreground tabular-nums pt-0.5">
                            {cMeta.attempt_summary}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (entry.kind === "outcome_session") {
                    const { dispAct, stageAct, callbackAct } = entry;
                    const dMeta = parseMeta(dispAct.metadata);
                    const verState = dMeta ? getVerificationState(dMeta.call_verified, dMeta) : null;
                    const isCrossCaller = Boolean(dMeta?.cross_caller);
                    const outcomeDotClass = verState
                      ? verState.dotClass
                      : "bg-muted-foreground/50";
                    return (
                      <div
                        key={entry.key}
                        className="px-3 py-2.5 space-y-1.5 hover:bg-muted/20 transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            {!verState && (
                              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${outcomeDotClass}`} />
                            )}
                            <Sparkles className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="text-[13px] font-medium text-foreground">{dispAct.title}</span>
                            {dispAct.new_value && (
                              <Badge variant="outline" className="text-[11px] h-5 px-2 py-0 rounded-md bg-muted/60 text-foreground border-border font-medium">
                                {dispAct.new_value}
                              </Badge>
                            )}
                            {isCrossCaller && (
                              <Badge
                                variant="outline"
                                className="text-[11px] h-5 px-1.5 py-0 gap-1 rounded-md border-border bg-muted/40 text-foreground font-normal"
                              >
                                <UserCheck className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  Called by {dMeta?.caller_name || dispAct.performed_by_name || "Colleague"}
                                  {dMeta?.assigned_to_name ? ` · Assigned to ${dMeta.assigned_to_name}` : ""}
                                </span>
                              </Badge>
                            )}
                            {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                          </div>
                          <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                            {formatClock(entry.timestamp)}
                          </span>
                        </div>
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap pl-3">
                          {dispAct.performed_by_name && (
                            <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                          )}
                          {stageAct?.new_value && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal">
                              <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                              <span>
                                {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                              </span>
                            </Badge>
                          )}
                          {callbackAct?.new_value && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal tabular-nums">
                              <CalendarClock className="w-2.5 h-2.5 text-muted-foreground" />
                              <span>
                                Callback:{" "}
                                {new Date(callbackAct.new_value).toLocaleString("en-IN", {
                                  day: "2-digit",
                                  month: "short",
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </Badge>
                          )}
                        </div>
                        {dispAct.description && (
                          <div className="ml-3 border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap">
                            {dispAct.description}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (entry.kind === "system_stack") {
                    const isExpanded = expandedKeys.has(entry.key);
                    return (
                      <div key={entry.key} className="px-3 py-1.5 hover:bg-muted/20 transition-colors">
                        <button
                          type="button"
                          onClick={() => toggleExpand(entry.key)}
                          className="w-full text-left flex items-center justify-between gap-2 text-xs text-muted-foreground cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 shrink-0" />
                            <Layers className="w-3 h-3" />
                            <span>{entry.items.length} system / field updates</span>
                          </span>
                          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                            {formatClock(entry.timestamp)}
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </span>
                        </button>
                        {isExpanded && (
                          <div className="mt-1.5 pl-4 divide-y divide-border border-t border-border">
                            {entry.items.map((it) => (
                              <div key={it.id} className="text-[11px] text-muted-foreground flex justify-between gap-2 py-1">
                                <span className="truncate">{it.title} {it.new_value ? `→ ${it.new_value}` : ""}</span>
                                <span className="tabular-nums shrink-0">{formatClock(it.created_at)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }

                  const act = entry.item;
                  const meta = parseMeta(act.metadata);
                  const isExpanded = expandedKeys.has(entry.key);
                  const hasDetails = Boolean(act.description || act.old_value || act.new_value);

                  const singleVerState =
                    (act.activity_type === "disposition" || String(act.activity_type) === "call_attempt") && meta
                      ? getVerificationState(meta.call_verified, meta)
                      : null;

                  const dotColor =
                    singleVerState
                      ? singleVerState.dotClass
                      : act.activity_type === "disposition"
                      ? "bg-foreground/60"
                      : "bg-muted-foreground/40";

                  const actValueLabel = getActivityValueLabel(act);
                  return (
                    <div
                      key={entry.key}
                      onClick={() => hasDetails && toggleExpand(entry.key)}
                      className={`px-3 py-2 space-y-1 transition-colors ${
                        hasDetails ? "cursor-pointer hover:bg-muted/20" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          {!singleVerState && (
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                          )}
                          {act.activity_type === "whatsapp" && <MessageSquare className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                          {act.activity_type === "note" && <FileText className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />}
                          {act.activity_type === "callback_scheduled" && <CalendarClock className="w-3 h-3 text-blue-600 dark:text-blue-400 shrink-0" />}
                          {act.activity_type === "assigned" && <UserCheck className="w-3 h-3 text-violet-600 dark:text-violet-400 shrink-0" />}
                          {String(act.activity_type) === "tag" && <Tag className="w-3 h-3 text-muted-foreground shrink-0" />}
                          {act.activity_type === "disposition" && <Sparkles className="w-3 h-3 text-primary shrink-0" />}
                          <span className="text-[13px] font-medium text-foreground truncate">{act.title}</span>
                          {actValueLabel && (
                            <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 rounded-md border-border font-normal tabular-nums capitalize">
                              {actValueLabel}
                            </Badge>
                          )}
                          {(act.activity_type === "disposition" || String(act.activity_type) === "call_attempt") && meta && (
                            <VerificationPill status={meta.call_verified} meta={meta} />
                          )}
                        </div>
                        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                          {formatClock(act.created_at)}
                        </span>
                      </div>

                      {!isExpanded && act.description && (
                        <div className="pl-3 text-xs text-muted-foreground truncate">
                          {act.performed_by_name ? `${act.performed_by_name} · ` : ""}
                          {act.description}
                        </div>
                      )}

                      {isExpanded && act.description && (
                        <div className="ml-3 border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap">
                          {act.description}
                          {act.performed_by_name && (
                            <div className="text-[11px] text-muted-foreground mt-1">
                              By {act.performed_by_name}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
