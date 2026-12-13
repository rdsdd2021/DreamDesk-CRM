"use client";

import React, { useMemo, useState } from "react";
import { Lead, LeadActivity, User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

function getVerificationState(status: any, meta?: Record<string, any> | null) {
  const flag = meta?.verification_flag;
  const legacyMismatch = meta?.call_mismatch;
  const isAutoRnr = meta?.auto_rnr === true || meta?.auto_logged === true;
  const isOtherPhone = status === "exempt" || (Boolean(meta?.call_source) && meta?.call_source !== "callsync");

  if (flag === "mismatch_unanswered" || legacyMismatch === "no_answer_connected_outcome") {
    return {
      key: "mismatch_unanswered",
      label: "Mismatch: Call Not Answered",
      dotClass: "bg-rose-500",
      iconClass: "text-rose-600",
      badgeClass: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_short_call") {
    return {
      key: "mismatch_short_call",
      label: "Mismatch: Short Call",
      dotClass: "bg-amber-500",
      iconClass: "text-amber-500",
      badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_connected_rnr" || legacyMismatch === "answered_unreachable_outcome") {
    return {
      key: "mismatch_connected_rnr",
      label: "Mismatch: Call Connected",
      dotClass: "bg-amber-500",
      iconClass: "text-amber-500",
      badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      Icon: AlertTriangle,
    };
  }
  if (isAutoRnr) {
    return {
      key: "auto_rnr",
      label: "Auto-Synced RNR",
      dotClass: "bg-orange-500",
      iconClass: "text-orange-500",
      badgeClass: "border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300",
      Icon: PhoneMissed,
    };
  }
  if (isOtherPhone) {
    return {
      key: "other_phone",
      label: "Other Phone",
      dotClass: "bg-teal-500",
      iconClass: "text-teal-600",
      badgeClass: "border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300",
      Icon: Smartphone,
    };
  }
  if (status === true) {
    return {
      key: "verified",
      label: "Verified",
      dotClass: "bg-emerald-500",
      iconClass: "text-emerald-600",
      badgeClass: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      Icon: CheckCircle2,
    };
  }
  if (status === "pending") {
    return {
      key: "pending",
      label: "Verifying (5m)",
      dotClass: "bg-blue-500",
      iconClass: "text-blue-500",
      badgeClass: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
      Icon: Clock,
    };
  }
  if (status === false) {
    return {
      key: "unverified",
      label: "Unverified — No Call Log",
      dotClass: "bg-rose-500",
      iconClass: "text-rose-500",
      badgeClass: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      Icon: AlertTriangle,
    };
  }
  return null;
}

function VerificationPill({ status, meta }: { status: any; meta?: Record<string, any> | null }) {
  const state = getVerificationState(status, meta);
  if (!state) return null;
  const Icon = state.Icon;
  return (
    <Badge
      variant="outline"
      className={`text-[10px] h-4 px-1.5 py-0 gap-0.5 ${state.badgeClass}`}
    >
      <Icon className="w-2.5 h-2.5" />
      <span>{state.label}</span>
    </Badge>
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
    <div className="space-y-3">
      {/* Compact Stats + Filter Bar */}
      <div className="rounded-xl border border-border/80 bg-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
            <Badge variant="outline" className="gap-1">
              <PhoneCall className="w-3 h-3 text-emerald-600" />
              <span>{stats.calls} Calls ({stats.connected} connected)</span>
            </Badge>
            <Badge variant="outline" className="gap-1">
              <MessageSquare className="w-3 h-3 text-emerald-500" />
              <span>{stats.whatsapp} WhatsApp</span>
            </Badge>
            <Badge variant="outline" className="gap-1">
              <FileText className="w-3 h-3 text-amber-500" />
              <span>{stats.notes} Notes</span>
            </Badge>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="h-7 px-2 text-[11px] gap-1"
          >
            <RotateCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "calls", label: "Calls & Outcomes" },
              { id: "whatsapp", label: "WhatsApp" },
              { id: "notes", label: "Notes" },
              { id: "system", label: "System" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFilter(t.id)}
              className={`px-2 py-1 rounded-md text-[10px] font-semibold transition-colors cursor-pointer ${
                filter === t.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
          <div className="relative flex-1 min-w-[130px] ml-auto">
            <Search className="w-3 h-3 absolute left-2 top-2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search timeline..."
              className="h-7 pl-6 text-[11px]"
            />
          </div>
        </div>

        {/* Inline Quick Note */}
        <form onSubmit={handleNoteSubmit} className="flex gap-1.5">
          <Input
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="Add a quick note to timeline..."
            className="h-7 text-[11px]"
          />
          <Button type="submit" size="sm" disabled={savingNote || !noteInput.trim()} className="h-7 px-2.5 text-[11px] gap-1">
            <Send className="w-3 h-3" />
            <span>Save</span>
          </Button>
        </form>
      </div>

      {/* Vertical Rail Feed */}
      {loading && activities.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">Loading timeline...</div>
      ) : groupedByDate.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-xl">
          No matching timeline events.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateLabel, entries]) => (
            <div key={dateLabel} className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                {dateLabel}
              </div>

              <div className="relative pl-4 border-l-2 border-border/70 space-y-2">
                {entries.map((entry) => {
                  if (entry.kind === "call_session") {
                    const { callAct, dispAct, stageAct, callbackAct } = entry;
                    const cMeta = parseMeta(callAct.metadata) || {};
                    const dMeta = dispAct ? parseMeta(dispAct.metadata) || {} : null;
                    const callType = String(cMeta.call_type || "outgoing").toLowerCase();
                    const dur = Number(cMeta.duration_sec || 0);
                    const ring = cMeta.ring_sec;
                    const isExpanded = expandedKeys.has(entry.key);

                    const CallIcon = callType.includes("in")
                      ? PhoneIncoming
                      : callType.includes("miss") || callType.includes("reject")
                      ? PhoneMissed
                      : PhoneOutgoing;

                    const verState = dMeta ? getVerificationState(dMeta.call_verified, dMeta) : null;
                    const isCrossCaller = Boolean(cMeta.cross_caller || dMeta?.cross_caller);
                    const railDotClass = verState
                      ? verState.key === "verified" && isCrossCaller
                        ? "bg-indigo-500"
                        : verState.dotClass
                      : isCrossCaller
                      ? "bg-indigo-500"
                      : dur >= 5
                      ? "bg-emerald-500"
                      : dur > 0
                      ? "bg-orange-500"
                      : "bg-amber-500";

                    return (
                      <div
                        key={entry.key}
                        className="relative rounded-xl border border-border/80 bg-card p-3 shadow-2xs space-y-2 hover:border-border transition-colors"
                      >
                        <span
                          className={`absolute -left-[23px] top-3.5 w-3 h-3 rounded-full ring-4 ring-background ${railDotClass}`}
                        />

                        {/* Tier 1: Primary Call & Outcome Signal */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <CallIcon
                              className={`w-3.5 h-3.5 shrink-0 ${
                                dur > 0 ? "text-emerald-600" : "text-amber-500"
                              }`}
                            />
                            <span className="text-xs font-bold text-foreground capitalize">
                              {callType}
                            </span>
                            <Badge variant="outline" className="text-[10px] h-5 px-1.5 py-0 font-mono">
                              {dur > 0 ? `Talk ${formatDur(dur)}` : "No Answer"}
                              {ring ? ` · Ring ${ring}s` : ""}
                            </Badge>
                            {cMeta.matched_label && (
                              <Badge variant="secondary" className="text-[10px] h-5 px-1.5 py-0">
                                {cMeta.matched_label}
                              </Badge>
                            )}
                            {dispAct?.new_value && (
                              <Badge className="text-[10px] h-5 px-2 py-0 bg-primary/15 text-primary border border-primary/30 hover:bg-primary/20 font-semibold">
                                {dispAct.new_value}
                              </Badge>
                            )}
                            {isCrossCaller && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 px-1.5 py-0 gap-1 border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                              >
                                <UserCheck className="w-2.5 h-2.5" />
                                <span>
                                  Called by {callAct.performed_by_name || cMeta.caller_name || dMeta?.caller_name || "Colleague"}
                                  {(cMeta.assigned_to_name || dMeta?.assigned_to_name) ? ` · Assigned to ${cMeta.assigned_to_name || dMeta?.assigned_to_name}` : ""}
                                </span>
                              </Badge>
                            )}
                            {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono text-muted-foreground">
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

                        {/* Tier 2: Actors, Stage Transition, Callback & Recording */}
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-foreground/80">
                            {callAct.performed_by_name || "Caller"}
                          </span>
                          {cMeta.contact_number && (
                            <span className="font-mono text-[10px]">· {cMeta.contact_number}</span>
                          )}
                          {dispAct?.performed_by_name &&
                            dispAct.performed_by_name !== callAct.performed_by_name && (
                              <span className="text-[10px]">
                                · Outcome by <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                              </span>
                            )}
                          {stageAct?.new_value && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 gap-0.5 border-slate-400/40 bg-slate-500/10 text-foreground">
                              <ArrowRight className="w-2.5 h-2.5" />
                              <span>
                                {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                              </span>
                            </Badge>
                          )}
                          {callbackAct?.new_value && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 gap-0.5 border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300">
                              <CalendarClock className="w-2.5 h-2.5" />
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
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold hover:bg-emerald-500/20 cursor-pointer"
                            >
                              <Play className="w-2.5 h-2.5" />
                              <span>{audioOpenKeys.has(entry.key) ? "Hide Recording" : "Play Recording"}</span>
                            </button>
                          )}
                        </div>

                        {cMeta.recording_url && audioOpenKeys.has(entry.key) && (
                          <audio
                            controls
                            autoPlay
                            preload="none"
                            src={cMeta.recording_url}
                            className="w-full h-8"
                          />
                        )}

                        {/* Tier 3: Outcome Notes & Remarks (always visible in card) */}
                        {(dispAct?.description || cMeta.note) && (
                          <div className="rounded-r-lg border-l-2 border-primary/50 bg-muted/35 px-2.5 py-1.5 text-[11px] text-foreground/90 whitespace-pre-wrap space-y-0.5">
                            {dispAct?.description && <div>{dispAct.description}</div>}
                            {cMeta.note && <div className="text-muted-foreground">Phone Note: {cMeta.note}</div>}
                          </div>
                        )}

                        {isExpanded && cMeta.attempt_summary && (
                          <div className="text-[10px] text-muted-foreground font-mono pt-0.5">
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
                      ? verState.key === "verified" && isCrossCaller
                        ? "bg-indigo-500"
                        : verState.dotClass
                      : isCrossCaller
                      ? "bg-indigo-500"
                      : "bg-primary";
                    return (
                      <div
                        key={entry.key}
                        className="relative rounded-xl border border-border/80 bg-card p-3 shadow-2xs space-y-2"
                      >
                        <span className={`absolute -left-[22px] top-3.5 w-2.5 h-2.5 rounded-full ${outcomeDotClass} ring-4 ring-background`} />
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span className="text-xs font-semibold text-foreground">{dispAct.title}</span>
                            {dispAct.new_value && (
                              <Badge className="text-[10px] h-5 px-2 py-0 bg-primary/15 text-primary border border-primary/30 font-semibold">
                                {dispAct.new_value}
                              </Badge>
                            )}
                            {isCrossCaller && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-5 px-1.5 py-0 gap-1 border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                              >
                                <UserCheck className="w-2.5 h-2.5" />
                                <span>
                                  Called by {dMeta?.caller_name || dispAct.performed_by_name || "Colleague"}
                                  {dMeta?.assigned_to_name ? ` · Assigned to ${dMeta.assigned_to_name}` : ""}
                                </span>
                              </Badge>
                            )}
                            {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                          </div>
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                            {formatClock(entry.timestamp)}
                          </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                          {dispAct.performed_by_name && (
                            <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                          )}
                          {stageAct?.new_value && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 gap-0.5 border-slate-400/40 bg-slate-500/10 text-foreground">
                              <ArrowRight className="w-2.5 h-2.5" />
                              <span>
                                {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                              </span>
                            </Badge>
                          )}
                          {callbackAct?.new_value && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 gap-0.5 border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300">
                              <CalendarClock className="w-2.5 h-2.5" />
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
                          <div className="rounded-r-lg border-l-2 border-primary/50 bg-muted/35 px-2.5 py-1.5 text-[11px] text-foreground/90 whitespace-pre-wrap">
                            {dispAct.description}
                          </div>
                        )}
                      </div>
                    );
                  }

                  if (entry.kind === "system_stack") {
                    const isExpanded = expandedKeys.has(entry.key);
                    return (
                      <div key={entry.key} className="relative">
                        <span className="absolute -left-[21px] top-2 w-2 h-2 rounded-full bg-muted-foreground/50 ring-4 ring-background" />
                        <button
                          type="button"
                          onClick={() => toggleExpand(entry.key)}
                          className="w-full text-left rounded-lg border border-border/50 bg-muted/20 hover:bg-muted/40 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5">
                            <Layers className="w-3 h-3" />
                            <span>{entry.items.length} system / field updates</span>
                          </span>
                          <span className="flex items-center gap-1.5 font-mono text-[10px]">
                            {formatClock(entry.timestamp)}
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </span>
                        </button>
                        {isExpanded && (
                          <div className="mt-1 space-y-1 pl-2">
                            {entry.items.map((it) => (
                              <div key={it.id} className="text-[10px] text-muted-foreground flex justify-between gap-2 bg-background border border-border/40 rounded px-2 py-1">
                                <span className="truncate">{it.title} {it.new_value ? `→ ${it.new_value}` : ""}</span>
                                <span className="font-mono shrink-0">{formatClock(it.created_at)}</span>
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
                      ? "bg-primary"
                      : act.activity_type === "whatsapp"
                      ? "bg-emerald-500"
                      : act.activity_type === "note"
                      ? "bg-amber-500"
                      : act.activity_type === "callback_scheduled"
                      ? "bg-violet-500"
                      : "bg-slate-400";

                  return (
                    <div
                      key={entry.key}
                      onClick={() => hasDetails && toggleExpand(entry.key)}
                      className={`relative rounded-lg border border-border/70 bg-card/70 px-2.5 py-1.5 space-y-1 ${
                        hasDetails ? "cursor-pointer hover:bg-muted/20" : ""
                      }`}
                    >
                      <span className={`absolute -left-[22px] top-2.5 w-2.5 h-2.5 rounded-full ${dotColor} ring-4 ring-background`} />

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          {act.activity_type === "whatsapp" && <MessageSquare className="w-3 h-3 text-emerald-500 shrink-0" />}
                          {act.activity_type === "note" && <FileText className="w-3 h-3 text-amber-500 shrink-0" />}
                          {act.activity_type === "callback_scheduled" && <CalendarClock className="w-3 h-3 text-violet-500 shrink-0" />}
                          {act.activity_type === "assigned" && <UserCheck className="w-3 h-3 text-indigo-500 shrink-0" />}
                          {String(act.activity_type) === "tag" && <Tag className="w-3 h-3 text-blue-500 shrink-0" />}
                          {act.activity_type === "disposition" && <Sparkles className="w-3 h-3 text-primary shrink-0" />}
                          <span className="text-[11px] font-semibold text-foreground truncate">{act.title}</span>
                          {act.new_value && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 font-mono">
                              {act.old_value ? `${act.old_value} → ` : ""}
                              {act.new_value}
                            </Badge>
                          )}
                          {(act.activity_type === "disposition" || String(act.activity_type) === "call_attempt") && meta && (
                            <VerificationPill status={meta.call_verified} meta={meta} />
                          )}
                        </div>
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {formatClock(act.created_at)}
                        </span>
                      </div>

                      {!isExpanded && act.description && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          {act.performed_by_name ? `${act.performed_by_name} · ` : ""}
                          {act.description}
                        </div>
                      )}

                      {isExpanded && act.description && (
                        <div className="rounded bg-muted/30 border border-border/50 p-2 text-[11px] text-foreground/90 whitespace-pre-wrap">
                          {act.description}
                          {act.performed_by_name && (
                            <div className="text-[10px] text-muted-foreground mt-1">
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
